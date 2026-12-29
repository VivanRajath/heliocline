import { createRoot } from 'react-dom/client'
import '@fontsource-variable/sora'
import '@fontsource-variable/manrope'
import './index.css'
import App from './App'

if ('scrollRestoration' in history) history.scrollRestoration = 'auto'
createRoot(document.getElementById('root')!).render(<App />)
