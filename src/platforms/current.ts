/** 지금 빌드하는 플랫폼의 화면 인식 함수 (팝업·제어판·러너가 쓴다) */
import { IS_IG } from '@/core/platform';
import * as threads from './threads/detect';
import * as instagram from './instagram/detect';

export type { Availability } from './threads/detect';
export const availability = IS_IG ? instagram.availability : threads.availability;
export const labelFor = IS_IG ? instagram.labelFor : threads.labelFor;
