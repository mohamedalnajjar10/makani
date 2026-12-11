import {AbilityBuilder, createMongoAbility} from '@casl/ability';

/**
 * Centralized CASL ability factory aligned with Makani master plan section 10.2.
 * @param {{id: string, role: string, status?: string, phone_verified_at?: unknown} | null} [user]
 */
export function defineAbilityFor(user) {
  const {can, cannot, build} = new AbilityBuilder(createMongoAbility);

  // Public / anonymous abilities
  can('read', ['Health', 'Location', 'Category', 'PublicProperty', 'Search', 'Plan', 'CompoundPage', 'SponsoredSlot']);
  can('create', 'CompoundLead');
  can(['register', 'login', 'refresh', 'logout'], 'Session');
  can('update', 'OtpDelivery');
  can('verify', 'WhatsappWebhook');

  if (!user || (user.status && user.status !== 'ACTIVE')) return build();

  // Authenticated active account (SEEKER and above)
  can(['read', 'update', 'delete'], 'User', {id: user.id});
  cannot('update', 'User', ['role', 'status', 'isVerifiedBadge', 'trustedPublisher']);
  can(['read', 'delete'], 'Session', {userId: user.id});
  can(['read', 'update', 'delete'], 'Favorite', {userId: user.id});
  can(['create', 'read', 'update', 'delete'], 'SavedSearch', {userId: user.id});
  can('reveal', 'Contact');
  can('create', ['Report','LeadEvent']);
  if (user.role === 'LISTER') can('read','LeadEvent',{ownerId:user.id});
  can(['create', 'read', 'update'], 'ViewingRequest', {seekerId: user.id});
  can(['read', 'update'], 'ViewingRequest', {ownerId: user.id});

  if (user.role === 'LISTER') can(['read','create'], 'PlanRequest', {userId:user.id});
  if (user.role === 'LISTER' && user.phone_verified_at) {
    can('create', 'Property');
    can('update', 'Property', {ownerId: user.id});
  }
  if (user.role === 'MODERATOR') {
    can('review', 'Property');
    can('triage', 'Report');
    can('verify', 'StaffSecondFactor');
  }

  if (user.role === 'ADMIN') {
    can('manage', 'all');
  }

  return build();
}
