import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { Crowd } from './Crowd.js';
import './style.css';

if (import.meta.env.MODE !== 'preview') void import('./fonts.js');
createRoot(document.getElementById('root')!).render(<StrictMode>{location.hash === '#crowd' ? <Crowd /> : <App />}</StrictMode>);
