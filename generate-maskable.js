const sharp = require('sharp');
const fs = require('fs');

async function processIcon(size) {
    const inputPath = `./public/icon-${size}.png`;
    const outputPathMaskable = `./public/icon-${size}-maskable.png`;
    
    // Scale image down to 80% of original size
    const padding = Math.floor(size * 0.1); // 10% padding on each side gives 80% content
    const innerSize = size - (padding * 2);

    try {
        await sharp(inputPath)
            .resize(innerSize, innerSize)
            .extend({
                top: padding,
                bottom: padding,
                left: padding,
                right: padding,
                background: { r: 15, g: 116, b: 102, alpha: 1 } // #0f7466
            })
            .toFile(outputPathMaskable);
        
        console.log(`Successfully generated ${outputPathMaskable}`);
    } catch (err) {
        console.error(`Error processing icon ${size}:`, err);
    }
}

async function main() {
    await processIcon(192);
    await processIcon(512);
}

main();
