#import <React/RCTBridgeModule.h>

// Bridge declarations for ios/AntiChat/OcrModule.swift.
@interface RCT_EXTERN_MODULE(AntiChatOcr, NSObject)

RCT_EXTERN_METHOD(image:(NSString *)path
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(pdfPage:(NSString *)path
                  index:(double)index
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end
