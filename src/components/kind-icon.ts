import { Clapperboard, FileText, Heart, MessageCircleReply, Quote, Repeat2, TextSearch, UserPlus, UserRound, Users, UserSearch, type LucideIcon } from 'lucide-react';
import type { JobKind } from '@/core/types';

/** 수집 종류별 아이콘. 수집기, 사용자 지정 등에서 같이 쓴다. */
export const KIND_ICON: Record<JobKind, LucideIcon> = {
  profile: UserRound,
  followers: Users,
  following: UserPlus,
  posts: FileText,
  replies: MessageCircleReply,
  search_posts: TextSearch,
  search_users: UserSearch,
  likers: Heart,
  reposters: Repeat2,
  quotes: Quote,
  reels: Clapperboard,
};
