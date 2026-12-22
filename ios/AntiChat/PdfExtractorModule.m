#import <React/RCTBridgeModule.h>

// Bridge declarations for ios/AntiChat/PdfExtractorModule.swift.
@interface RCT_EXTERN_MODULE(AntiChatPdf, NSObject)

RCT_EXTERN_METHOD(pages:(NSString *)path
                  start:(double)start
                  count:(double)count
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(render:(NSString *)path
                  index:(double)index
                  width:(double)width
                  out:(NSString *)out
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(print:(NSString *)html
                  out:(NSString *)out
                  pageWidth:(double)pageWidth
                  pageHeight:(double)pageHeight
                  margin:(double)margin
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end
