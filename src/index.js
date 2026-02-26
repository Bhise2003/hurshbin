/**
 * index.js — Application Entry Point
 * 
 * Boots the React app by mounting the root <App /> component
 * into the #root div defined in public/index.html.
 * React.StrictMode enables extra development warnings.
 */
import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<React.StrictMode><App /></React.StrictMode>);
