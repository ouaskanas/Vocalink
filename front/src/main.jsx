import React from 'react';
import ReactDOM from 'react-dom/client';
// Before the app: its styles must be able to override these.
import '@fontsource-variable/hanken-grotesk/wght.css';
import './index.css';
import App from './App.jsx';
import { AuthProvider } from './service/authContext.jsx';
import { cryptoReady } from './service/crypto.js';

await cryptoReady;

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </React.StrictMode>
);
