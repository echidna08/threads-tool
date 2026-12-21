import React from 'react';
import ReactDOM from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import '@/styles.css';
import { PLATFORM, PRODUCT } from '@/core/platform';
import { Popup } from './Popup';

document.documentElement.dataset.platform = PLATFORM;
document.title = PRODUCT;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* 운영체제의 '애니메이션 줄이기' 설정을 따른다 */}
    <MotionConfig reducedMotion="user">
      <Popup />
    </MotionConfig>
  </React.StrictMode>,
);
