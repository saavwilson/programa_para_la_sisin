export const MEDIA_PROTOCOL_SCHEME = 'fws-media';

export function toMediaProtocolUrl(filePath: string): string {
  return `${MEDIA_PROTOCOL_SCHEME}://local/?path=${encodeURIComponent(filePath)}`;
}
