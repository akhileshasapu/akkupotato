import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// Don't run inside another site's frame (clickjacking).
if (window.top !== window.self) {
  document.body.textContent = '';
  throw new Error('This page cannot be shown inside a frame.');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
