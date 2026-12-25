declare module '*.lua' {
    const content: string;
    export default content;
}

declare module '*.man.txt' {
    const content: string;
    export default content;
}

declare module 'pdfjs-dist/legacy/build/pdf.worker.mjs';
