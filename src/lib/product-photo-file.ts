export const PRODUCT_PHOTO_READ_ERROR =
  "Não foi possível ler uma das fotos. Salve a foto no celular e selecione-a novamente.";

/** Read while the picker still owns the file, before clearing its input. */
export function snapshotProductPhoto(file: File): Promise<File> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const fail = () => reject(new Error(PRODUCT_PHOTO_READ_ERROR));
    reader.onerror = fail;
    reader.onabort = fail;
    reader.onload = () => {
      try {
        if (!(reader.result instanceof ArrayBuffer) || reader.result.byteLength !== file.size)
          return fail();
        resolve(
          new File([reader.result], file.name, {
            type: file.type,
            lastModified: file.lastModified,
          }),
        );
      } catch {
        fail();
      }
    };
    // Start in the picker change event, rather than retaining a temporary
    // Android/cloud-provider file handle until the product is submitted.
    reader.readAsArrayBuffer(file);
  });
}
