export function readResponseBlob(response: Response): Promise<Blob> {
  return response.blob();
}
