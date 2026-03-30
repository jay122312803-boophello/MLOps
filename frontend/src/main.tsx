import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@fortawesome/fontawesome-free/css/all.min.css'
import './styles/app.base.css'
import './styles/app.layout.css'
import './styles/app.components.core.css'
import './styles/app.components.ext.css'
import './styles/app.pages.asset.css'
import './styles/app.pages.scheduling.css'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import { AuthProvider } from './contexts/AuthContext.tsx'

const queryClient = new QueryClient()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider>
        <App />
      </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
