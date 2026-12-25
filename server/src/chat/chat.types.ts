/** The normalized public half of a browser's P-256 ECDH chat key. */
export type ChatPublicKey = {
  readonly kty: 'EC';
  readonly crv: 'P-256';
  readonly x: string;
  readonly y: string;
};
