#!/usr/bin/env node
/**
 * Phase 16 (D3): moves recordings from the old archive layout
 *
 *   commons/<userId>_<n>/<category_slug>/<video_slug>/<video_slug>.webm
 *
 * to the new one (src/utils/archiveNames.js):
 *
 *   commons/<Name (id6)>/<Category label>/<Sign title>/<sign_slug>__take-01__2026-12-15.webm
 *
 * Dry run by default: it prints what it would do as CSV and changes nothing. --limit <n> applies
 * only the first n moves (to try one file first); the rest stay "would move" for a later run. With --apply it
 * moves and renames each file with one files.update (addParents/removeParents), so Drive file
 * ids, and every pointer to them, stay the same; then it updates the submission's archivePath
 * and takeNumber and the contributor's folder id. It is idempotent: a submission already where it
 * belongs is skipped, so it can be run again after a failure. Finally it removes the old
 * <userId>_<n> folders that are left empty.
 *
 *   node scripts/migrateDriveLayout.js                 # dry run, CSV to stdout
 *   node scripts/migrateDriveLayout.js --apply --limit 1 --csv /tmp/drive-layout.csv
 *   node scripts/migrateDriveLayout.js --apply --csv /tmp/drive-layout.csv
 *
 * Phase 16.1: it ships in the API image (the only script there), so it runs in Coolify's
 * Terminal for the API app, from /app, with the API's own environment. It can also run from
 * backend/ on a team machine with the same variables. A take that already has a number keeps it; one without
 * (from before Phase 16) gets the next number after the highest so far for that contributor and
 * video, in submission order, so numbers are never reused after a delete. See deploy/README.md.
 */
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { archiveLocation, ARCHIVE_ROOT } from '../src/utils/archiveNames.js'
import { csvRow } from '../src/utils/csv.js'

export const CSV_COLUMNS = ['submissionId', 'action', 'oldPath', 'newPath', 'takeNumber', 'driveFileId', 'note']
// The old top folders: <userId>_<n>.
const OLD_FOLDER = /^[a-f\d]{24}_\d+$/i

const extOf = (recording) => {
  const name = String(recording.archivePath ?? recording.key ?? '')
  const match = /(\.[a-z0-9]{2,5})$/i.exec(name)
  if (match) return match[1].toLowerCase()
  return recording.mimeType === 'video/mp4' ? '.mp4' : recording.mimeType === 'video/quicktime' ? '.mov' : '.webm'
}

/**
 * What should happen to every submission, oldest first: its take number and new place. Pure
 * apart from reading the database through `models`.
 */
export async function planMigration({ Submission, User, Video, Category }, { timeZone } = {}) {
  const [users, videos, categories] = await Promise.all([User.find().lean(), Video.find().select('title category').lean(), Category.find().lean()])
  const userMap = new Map(users.map((user) => [String(user._id), user]))
  const videoMap = new Map(videos.map((video) => [String(video._id), video]))
  const categoryMap = new Map(categories.map((category) => [String(category._id), category]))
  const takes = new Map()
  const plan = []
  for await (const submission of Submission.find().sort({ createdAt: 1, _id: 1 }).lean().cursor()) {
    const pair = `${submission.user}:${submission.video}`
    const takeNumber = submission.takeNumber ?? (takes.get(pair) ?? 0) + 1
    takes.set(pair, Math.max(takes.get(pair) ?? 0, takeNumber))
    const recording = submission.recording ?? {}
    const user = userMap.get(String(submission.user))
    const video = videoMap.get(String(submission.video))
    const row = { submission, takeNumber, oldPath: recording.archivePath ?? null, driveFileId: recording.key ?? null }
    if (!user || !video) {
      // Deleted accounts keep their recordings (C3): their name is gone, so they stay put.
      plan.push({ ...row, action: 'skip', newPath: null, note: !user ? 'account deleted' : 'video deleted' })
      continue
    }
    const location = archiveLocation({
      user, video, category: categoryMap.get(String(video.category)), takeNumber, date: submission.createdAt, ext: extOf(recording), timeZone,
    })
    const newPath = `${location.folder}/${location.fileName}`
    const done = row.oldPath === newPath && submission.takeNumber === takeNumber
    plan.push({ ...row, action: done ? 'unchanged' : 'move', newPath, location, user })
  }
  return plan
}

/**
 * Runs the plan. `storage` is storageService (or a stand-in in tests). Returns the counts; each
 * row is written to `out` as CSV as it is handled.
 */
export async function migrateDriveLayout({ models, storage, apply = false, limit = Infinity, timeZone, out = process.stdout, log = console }) {
  const plan = await planMigration(models, { timeZone })
  const counts = { moved: 0, unchanged: 0, skipped: 0, failed: 0, foldersRemoved: 0 }
  let attempted = 0
  let left = 0
  out.write(csvRow(CSV_COLUMNS))
  const folderOf = new Map()
  for (const item of plan) {
    const { submission } = item
    let { action, note = '' } = item
    // Phase 16.1 (--limit): past the first `limit` moves, a move is only reported, as in a dry run.
    const now = apply && attempted < limit
    if (action === 'move' && apply && !now) {
      left += 1
      out.write(csvRow([String(submission._id), 'would move', item.oldPath, item.newPath, item.takeNumber, item.driveFileId, 'left for a later run (--limit)']))
      continue
    }
    if (action === 'move' && apply) {
      attempted += 1
      try {
        const { key } = await storage.moveStored(submission.recording, { folder: item.location.folder, fileName: item.location.fileName })
        await models.Submission.updateOne({ _id: submission._id }, {
          $set: { 'recording.archivePath': item.newPath, 'recording.key': key, takeNumber: item.takeNumber },
        })
        folderOf.set(String(submission.user), { user: item.user, location: item.location, driver: submission.recording.driver })
      } catch (error) {
        action = 'failed'
        note = error.message
        log.error?.(`Could not move submission ${submission._id}: ${error.message}`)
      }
    }
    if (action === 'move') counts.moved += 1
    else if (action === 'unchanged') counts.unchanged += 1
    else if (action === 'skip') counts.skipped += 1
    else counts.failed += 1
    out.write(csvRow([String(submission._id), apply || action !== 'move' ? action : 'would move', item.oldPath, item.newPath, item.takeNumber, item.driveFileId, note]))
  }

  if (apply) {
    // Each contributor's folder id, so a later name change renames that one folder (D2).
    for (const { user, location, driver } of folderOf.values()) {
      if (driver !== storage.archiveDriverName()) continue
      try {
        const id = await storage.archiveFolderId(location.contributorPath)
        if (id) await models.User.updateOne({ _id: user._id }, { $set: { archiveFolder: { id, name: location.contributor } } })
      } catch (error) {
        log.error?.(`Could not record the folder of user ${user._id}: ${error.message}`)
      }
    }
    // The old <userId>_<n> folders, once nothing is left in them.
    const drivers = new Set(plan.map((item) => item.submission.recording?.driver).filter(Boolean))
    for (const driver of drivers) {
      for (const name of await storage.listFolders(driver, ARCHIVE_ROOT)) {
        if (!OLD_FOLDER.test(name)) continue
        if (await storage.removeFolderIfEmpty(driver, `${ARCHIVE_ROOT}/${name}`)) counts.foldersRemoved += 1
      }
    }
  }
  // Only with --limit, when some moves were left for a later run.
  return left ? { ...counts, left } : counts
}

export const USAGE = `Moves archived recordings to the readable Drive layout (Phase 16, D3).

Usage: node scripts/migrateDriveLayout.js [--apply] [--limit <n>] [--csv <file>]

  (no options)   Dry run: prints the plan as CSV and changes nothing.
  --apply        Moves the files and updates the database.
  --limit <n>    With --apply, moves only the first n files (try --limit 1 first).
  --csv <file>   Writes the CSV to <file> (for example /tmp/drive-layout.csv) instead of stdout.
  --help         Shows this text.

It uses the API's environment (MONGODB_URI and the archive's Google variables): in Coolify,
run it in the API app's Terminal, from /app. A summary line goes to stderr.
`

/** The command-line options; throws a readable error for a bad --limit. */
export function parseOptions(args) {
  const { values } = parseArgs({
    args,
    options: { apply: { type: 'boolean', default: false }, csv: { type: 'string' }, limit: { type: 'string' }, help: { type: 'boolean', default: false } },
  })
  let limit = Infinity
  if (values.limit !== undefined) {
    if (!/^[1-9]\d*$/.test(values.limit)) throw new Error(`--limit must be a whole number of 1 or more, not "${values.limit}".`)
    limit = Number(values.limit)
  }
  return { apply: values.apply, csv: values.csv, limit, help: values.help }
}

async function main() {
  const values = parseOptions(process.argv.slice(2))
  if (values.help) {
    process.stdout.write(USAGE)
    return
  }
  const [{ connectDb, disconnectDb }, { storageService }, { Submission }, { User }, { Video }, { Category }] = await Promise.all([
    import('../src/config/db.js'),
    import('../src/services/storage/index.js'),
    import('../src/models/Submission.js'),
    import('../src/models/User.js'),
    import('../src/models/Video.js'),
    import('../src/models/Category.js'),
  ])
  const { env } = await import('../src/config/env.js')
  await connectDb(env.MONGODB_URI)
  const out = values.csv ? fs.createWriteStream(path.resolve(values.csv)) : process.stdout
  try {
    const counts = await migrateDriveLayout({ models: { Submission, User, Video, Category }, storage: storageService, apply: values.apply, limit: values.limit, timeZone: env.ARCHIVE_TIMEZONE, out })
    const summary = values.apply
      ? `Moved ${counts.moved}, already in place ${counts.unchanged}, skipped ${counts.skipped}, failed ${counts.failed}; removed ${counts.foldersRemoved} empty old folders.${counts.left ? ` ${counts.left} left for a later run (--limit).` : ''}`
      : `Dry run: ${counts.moved} to move, ${counts.unchanged} already in place, ${counts.skipped} skipped. Nothing was changed; run again with --apply.`
    process.stderr.write(`${summary}\n`)
    if (counts.failed) process.exitCode = 1
  } finally {
    if (out !== process.stdout) await new Promise((resolve) => out.end(resolve))
    await disconnectDb()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`)
    process.exit(1)
  })
}
