import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const { source, videos } = JSON.parse(fs.readFileSync('config/public-videos.json', 'utf8'))
const html = fs.readFileSync('public/index.html', 'utf8')
const llms = fs.readFileSync('public/llms.txt', 'utf8')
const graph = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/u)[1])['@graph']
const list = graph.find((node) => node['@type'] === 'ItemList' && node['@id'] === 'https://whisperalmanac.com/#watch-list')

test('selected videos are verified public links, consistent across visible copy, schema and llms.txt', () => {
  assert.equal(source, 'https://www.youtube.com/@whisperalmanac/videos')
  assert.ok(videos.length, 'video list has no verified entries')
  assert.equal(new Set(videos.map(v => v.id)).size, videos.length, 'duplicate video ID')
  assert.ok(list, 'visible video list missing ItemList')
  assert.equal(list.numberOfItems, videos.length)
  assert.equal(list.itemListElement.length, videos.length)
  const section = html.match(/<section aria-labelledby="watch-list">([\s\S]*?)<\/section>/u)?.[1] ?? ''
  assert.ok(section, 'public links are not visible on homepage')
  assert.equal((section.match(/href="https:\/\/www\.youtube\.com\/watch\?v=/gu) || []).length, videos.length)
  for (const [index, video] of videos.entries()) {
    assert.match(video.id, /^[A-Za-z0-9_-]{11}$/u)
    assert.match(video.publiclyVerifiedOn, /^\d{4}-\d{2}-\d{2}$/u)
    assert.match(video.verification, /player reported OK/u)
    assert.equal(video.url, 'https://www.youtube.com/watch?v=' + video.id)
    assert.ok(video.durationSeconds > 0)
    const escapedTitle = video.title.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    assert.ok(section.includes('href="' + video.url + '">' + escapedTitle + '</a>'), 'visible link drift: ' + video.id)
    assert.ok(llms.includes('[' + video.title + '](' + video.url + ')'), 'llms.txt link drift: ' + video.id)
    assert.deepEqual(list.itemListElement[index], { '@type': 'ListItem', position: index + 1, name: video.title, url: video.url })
  }
})
