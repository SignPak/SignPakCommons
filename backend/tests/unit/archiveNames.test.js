import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  archiveLocation, asciiSlug, contributorFolderName, contributorFolderOf, folderName, itemFolderName, shortId, signSlug, takeFileName,
} from '../../src/utils/archiveNames.js'

const user = { _id: '64b7f0c2a1b2c3d4e5a1b2c3', firstName: 'Ayesha', surname: 'Khan' }

describe('D1: archive folder and file names', () => {
  test('D1: folder names keep the letters and case (Urdu too) and drop only slashes, colons, the other characters Windows refuses, and control characters', () => {
    assert.equal(folderName('Greetings & Phrases'), 'Greetings & Phrases')
    assert.equal(folderName('سلام دوست'), 'سلام دوست')
    assert.equal(folderName('a/b\\c:d*e?f"g<h>i|j'), 'a b c d e f g h i j')
    assert.equal(folderName('tab\there\u0000nul\u007fdel'), 'tab here nul del')
    assert.equal(folderName('  ..Hidden.  '), 'Hidden', 'no leading or trailing dots or spaces')
    assert.equal(folderName('..'), '', 'never "." or ".."')
    assert.equal(folderName('x'.repeat(200)).length, 80, 'capped at 80')
  })

  test('D1: the contributor folder is "Name (id6)", with the last six characters of the id', () => {
    assert.equal(shortId(user._id), 'a1b2c3')
    assert.equal(contributorFolderName(user), 'Ayesha Khan (a1b2c3)')
    assert.equal(contributorFolderName({ ...user, firstName: 'A/B', surname: '"Khan"' }), 'A B Khan (a1b2c3)')
    assert.equal(contributorFolderName({ ...user, firstName: '???', surname: '' }), 'Contributor (a1b2c3)')
  })

  test('D1: an empty category or sign name falls back to the English title, then the id, never "untitled"', () => {
    assert.equal(itemFolderName('Food', { videoTitle: 'Bread', id: 'c1' }), 'Food')
    assert.equal(itemFolderName('???', { videoTitle: 'سلام, Hello', id: 'c1' }), 'hello')
    assert.equal(itemFolderName('', { videoTitle: 'سلام', id: 'c1' }), 'c1')
    assert.equal(signSlug({ _id: 'v1', title: 'Good Morning!' }), 'good_morning')
    assert.equal(signSlug({ _id: 'v1', title: 'صبح بخیر' }), 'v1', 'an Urdu-only title uses the video id')
    assert.equal(asciiSlug('Café au lait'), 'cafe_au_lait')
  })

  test('D1: the file name carries the sign, a two-digit take number and the UTC date', () => {
    assert.equal(takeFileName({ slug: 'hello', takeNumber: 1, date: '2026-12-15T23:30:00Z', ext: '.mp4' }), 'hello__take-01__2026-12-15.mp4')
    assert.equal(takeFileName({ slug: 'hello', takeNumber: 12, date: new Date('2026-12-18T01:00:00Z'), ext: '.webm' }), 'hello__take-12__2026-12-18.webm')
  })

  test('D1: one take\'s place: commons/<Name (id6)>/<Category>/<Sign>/<file>', () => {
    const location = archiveLocation({
      user, video: { _id: 'v1', title: 'Good Morning' }, category: { _id: 'c1', label: 'Greetings' }, takeNumber: 2, date: '2026-12-15T10:00:00Z', ext: '.webm',
    })
    assert.deepEqual(location, {
      contributor: 'Ayesha Khan (a1b2c3)',
      contributorPath: 'commons/Ayesha Khan (a1b2c3)',
      folder: 'commons/Ayesha Khan (a1b2c3)/Greetings/Good Morning',
      fileName: 'good_morning__take-02__2026-12-15.webm',
    })
    assert.equal(contributorFolderOf(`${location.folder}/${location.fileName}`), 'Ayesha Khan (a1b2c3)')
    assert.equal(contributorFolderOf('commons/64b7f0c2a1b2c3d4e5a1b2c3_0/greetings/hello/hello.webm'), '64b7f0c2a1b2c3d4e5a1b2c3_0', 'an old path names its old folder')
    assert.equal(contributorFolderOf(null), null)
    assert.equal(contributorFolderOf('videos/x.mp4'), null)
  })
})
