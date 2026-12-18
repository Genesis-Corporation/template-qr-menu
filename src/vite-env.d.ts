/// <reference types="vite/client" />

declare module "virtual:image-dimensions" {
  export type ImageDimensions = {
    readonly width: number;
    readonly height: number;
  };
  export const IMAGE_DIMENSIONS: Record<string, ImageDimensions>;
}

