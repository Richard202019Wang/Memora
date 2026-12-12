// Read only the embedded text layer. Do not render pages or open links.
import Foundation
import PDFKit

let input = FileHandle.standardInput.readDataToEndOfFile()
guard let document = PDFDocument(data: input), !document.isEncrypted,
      document.allowsCopying, document.pageCount > 0 else { exit(1) }
guard document.pageCount <= 30 else { exit(2) }
var result = ""
for index in 0..<document.pageCount {
    autoreleasepool {
        let text = document.page(at: index)?.string?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if !text.isEmpty {
            if !result.isEmpty { result.append("\n\n") }
            result.append(text)
        }
        if result.utf16.count > 10000 { exit(2) }
    }
}
guard !result.isEmpty else { exit(3) }
FileHandle.standardOutput.write(Data(result.utf8))
