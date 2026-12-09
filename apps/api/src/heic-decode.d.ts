declare module 'heic-decode' {
  interface DecodedImage {
    data: Uint8ClampedArray;
    width: number;
    height: number;
  }
  interface HeicImage {
    width: number;
    height: number;
    decode(): Promise<DecodedImage>;
  }
  const decoder: {
    all(input: {buffer: Uint8Array}): Promise<HeicImage[] & {dispose(): void}>;
  };
  export default decoder;
}
