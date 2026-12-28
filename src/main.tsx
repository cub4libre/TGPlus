import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './styles.css';

// Prevent GramJS internal TypeNotFoundError debug alert() from blocking batch tasks
const nativeAlert = window.alert.bind(window);
window.alert = (message?: unknown) => {
  if (typeof message === 'string' && message.includes('Missing MTProto Entity')) {
    console.debug('[GramJS ignored TL notice]', message);
    return;
  }
  nativeAlert(message);
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
