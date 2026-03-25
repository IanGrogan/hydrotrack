import sharp from 'sharp'

await sharp('../icon-source.svg').resize(192, 192).png().toFile('public/icons/icon-192.png')
await sharp('../icon-source.svg').resize(512, 512).png().toFile('public/icons/icon-512.png')
console.log('Icons generated successfully.')
