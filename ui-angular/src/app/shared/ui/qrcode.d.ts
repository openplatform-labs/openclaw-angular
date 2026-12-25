// qrcode 1.5.4 ships plain JavaScript without types. This is the part that the app uses.
declare module "qrcode" {
  export type QrCodeErrorCorrectionLevel = "L" | "M" | "Q" | "H";

  /** Row by row. A module of `data` is dark when it is not 0. */
  export type QrCodeModules = {
    readonly size: number;
    readonly data: Uint8Array;
    /** The function patterns, which carry no data. */
    readonly reservedBit: Uint8Array;
  };

  const qrcode: {
    /** Throws for an empty text and for one that no QR code can hold. */
    create(
      text: string,
      options?: { errorCorrectionLevel?: QrCodeErrorCorrectionLevel },
    ): { readonly modules: QrCodeModules };
  };
  export default qrcode;
}
