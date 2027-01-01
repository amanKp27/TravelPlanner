import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/fraunces/wght.css'
import '@fontsource-variable/fraunces/wght-italic.css'
import '@fontsource-variable/dm-sans/wght.css'
import './index.css'
import './theme.css'
import {Soundtrack} from './Soundtrack.jsx'
import App from './App.jsx'
import './rovia.css'
import './updates.css'
document.documentElement.dataset.theme=localStorage.getItem("rovia.theme") || "light"

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Soundtrack><App /></Soundtrack>
  </StrictMode>,
)
