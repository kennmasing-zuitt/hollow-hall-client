// QR helpers. The code itself is made by the qrcode-generator library (error correction M);
// these two functions only turn it into a grid and into an SVG path.
import qrcode from "qrcode-generator";

// The two colours of the code: ink modules on bone. Never filtered or greyscaled.
export const QR_INK = "#141212";
export const QR_BONE = "#ECE6DC";
// Empty modules around the code. The QR standard asks for at least 4.
export const QR_QUIET = 4;

// text -> square grid of booleans (true = dark module).
export function qrMatrix(text) {
    const code = qrcode(0, "M"); // 0: pick the smallest version that fits
    code.addData(String(text));
    code.make();
    const size = code.getModuleCount();
    return Array.from({ length: size }, (_, row) =>
        Array.from({ length: size }, (_, col) => code.isDark(row, col)),
    );
}

// grid -> one SVG path, one 1×1 square per dark module, moved by `quiet` modules so the
// quiet zone is empty. The matching viewBox is `0 0 ${size} ${size}`, see qrSize.
export function qrPath(matrix, quiet = QR_QUIET) {
    const parts = [];
    matrix.forEach((cells, row) => {
        cells.forEach((dark, col) => {
            if (dark) parts.push(`M${col + quiet} ${row + quiet}h1v1h-1z`);
        });
    });
    return parts.join("");
}

// Width of the whole drawing in modules, quiet zone included.
export function qrSize(matrix, quiet = QR_QUIET) {
    return matrix.length + quiet * 2;
}
