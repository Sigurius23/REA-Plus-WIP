/** Random-access bytes from one already-admitted source; acquisition/cleanup belong to its caller. */
export interface ByteSource {
  readonly size: number;
  readonly prefix?: Buffer;
  readRange(offset: number, length: number): Promise<Buffer>;
}
