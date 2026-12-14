export const mediaPartSize=2*1024*1024;
export const mediaUploadLimit={image:7*1024*1024,video:12*1024*1024};
export type MediaKind=keyof typeof mediaUploadLimit;
