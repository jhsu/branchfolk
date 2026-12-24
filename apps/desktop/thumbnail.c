#include <stddef.h>
#include <stdint.h>
#ifndef __APPLE__
void family_dock_icon(void) {}
#endif
#ifdef __APPLE__
#include <CoreFoundation/CoreFoundation.h>
#include <CoreGraphics/CoreGraphics.h>
#include <ImageIO/ImageIO.h>
#endif

// Decode only a bounded, EXIF-oriented thumbnail. No paths or URLs cross the ABI.
// Returns the pixel dimensions packed as width:height, or zero on failure.
uint64_t family_thumbnail(const uint8_t *data, size_t len, uint8_t *out, size_t capacity) {
#ifdef __APPLE__
    if (!data || !len || len > 32*1024*1024 || !out) return 0;
    CFDataRef bytes = CFDataCreateWithBytesNoCopy(NULL, data, len, kCFAllocatorNull);
    if (!bytes) return 0;
    CGImageSourceRef source = CGImageSourceCreateWithData(bytes, NULL);
    CFRelease(bytes);
    if (!source) return 0;
    int edge = 512;
    CFNumberRef limit = CFNumberCreate(NULL, kCFNumberIntType, &edge);
    const void *keys[] = {kCGImageSourceCreateThumbnailFromImageAlways,
                          kCGImageSourceCreateThumbnailWithTransform,
                          kCGImageSourceThumbnailMaxPixelSize};
    const void *values[] = {kCFBooleanTrue, kCFBooleanTrue, limit};
    CFDictionaryRef options = CFDictionaryCreate(NULL, keys, values, 3,
        &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
    CGImageRef image = CGImageSourceCreateThumbnailAtIndex(source, 0, options);
    CFRelease(options);
    CFRelease(limit);
    CFRelease(source);
    if (!image) return 0;
    size_t w = CGImageGetWidth(image), h = CGImageGetHeight(image);
    if (!w || !h || w > 512 || h > 512 || w*h*4 > capacity) {
        CGImageRelease(image);
        return 0;
    }
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef ctx = CGBitmapContextCreate(out, w, h, 8, w*4, space,
        kCGBitmapByteOrder32Big | kCGImageAlphaPremultipliedLast);
    CGColorSpaceRelease(space);
    if (ctx) {
        CGContextDrawImage(ctx, CGRectMake(0, 0, w, h), image);
        CGContextRelease(ctx);
    }
    CGImageRelease(image);
    if (!ctx) return 0;
    // Blood UI accepts straight-alpha RGBA.
    for (size_t i = 0; i < w*h*4; i += 4) {
        unsigned alpha = out[i+3];
        if (!alpha || alpha == 255) continue;
        for (size_t j = i; j < i+3; ++j) {
            unsigned channel = (out[j]*255u + alpha/2) / alpha;
            out[j] = channel > 255 ? 255 : channel;
        }
    }
    return ((uint64_t)w << 32) | h;
#else
    return 0;
#endif
}
