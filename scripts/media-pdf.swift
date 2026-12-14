// Read only the embedded text layer. Do not render pages or open links.
import Foundation
import PDFKit

let input = FileHandle.standardInput.readDataToEndOfFile()
guard let document = PDFDocument(data: input), !document.isEncrypted,
      document.allowsCopying, document.pageCount > 0 else { exit(1) }
let archive = CommandLine.arguments.contains("--pages")
guard document.pageCount <= (archive ? 100 : 30) else { exit(2) }
var pages = [String]()
var total = 0
for index in 0..<document.pageCount {
    autoreleasepool {
        let text = document.page(at: index)?.string?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        total += text.utf16.count
        if total > (archive ? 100000 : 10000) { exit(2) }
        pages.append(text)
    }
}
guard total > 0 else { exit(3) }
if archive {
    // Retain blank page slots so the next citation opens the right page.
    let result = try JSONSerialization.data(withJSONObject: ["pages": pages])
    FileHandle.standardOutput.write(result)
} else {
    let result = pages.filter { !$0.isEmpty }.joined(separator: "\n\n")
    guard result.utf16.count <= 10000 else { exit(2) }
    FileHandle.standardOutput.write(Data(result.utf8))
}
