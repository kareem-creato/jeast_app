/**
 * Shared JWT issuance/verification metadata.
 *
 * These values are pinned so a token minted for another JEASR deployment or
 * audience cannot be replayed against this backend. Changing either value
 * invalidates previously issued tokens by design.
 */
export const JWT_ISSUER = 'jeasr-backend';
export const JWT_AUDIENCE = 'jeasr-clients';
export const JWT_ALGORITHM = 'HS256';
