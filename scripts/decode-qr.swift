// 用 macOS 內建 CoreImage 解碼 QR Code 圖片，逐行輸出內容。供 server/qr.test.mjs 驗證使用。
import CoreImage
import Foundation

let detector = CIDetector(ofType: CIDetectorTypeQRCode, context: nil, options: [CIDetectorAccuracy: CIDetectorAccuracyHigh])!
for path in CommandLine.arguments.dropFirst() {
  guard let image = CIImage(contentsOf: URL(fileURLWithPath: path)) else { print("ERR"); continue }
  let text = detector.features(in: image).compactMap { ($0 as? CIQRCodeFeature)?.messageString }.first ?? "NONE"
  print(text.replacingOccurrences(of: "\n", with: "\\n"))
}
