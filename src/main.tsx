import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AppProvider } from './state';
import { initialState } from './domain';
import './styles.css';
import './availability';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppProvider initialState={initialState}>
      <App />
    </AppProvider>
  </React.StrictMode>,
);
