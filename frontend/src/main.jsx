import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/fraunces/wght.css'
import '@fontsource-variable/fraunces/wght-italic.css'
import '@fontsource-variable/dm-sans/wght.css'
import './index.css'
import './theme.css'
import App from './App.jsx'
import './rovia.css'
document.documentElement.dataset.theme=localStorage.getItem("rovia.theme") || "light"

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
