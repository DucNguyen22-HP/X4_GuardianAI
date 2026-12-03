export function canReadOwnedResource(actorId: string, ownerId: string | null | undefined) {
  return Boolean(actorId && ownerId && actorId === ownerId);
}

export function canReadAsGuardian(actorId: string, protectedOwnerId: string | null | undefined, links: { guardian_auth_user_id?: string | null; protected_auth_user_id?: string | null }[]) {
  return Boolean(protectedOwnerId && links.some((link) => link.guardian_auth_user_id === actorId && link.protected_auth_user_id === protectedOwnerId));
}