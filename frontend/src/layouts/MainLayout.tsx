import React, { useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

interface MainLayoutProps {
  children: React.ReactNode
}

export const MainLayout: React.FC<MainLayoutProps> = ({ children }) => {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  const pathname = location.pathname

  const activeMenu = useMemo(() => {
    if (pathname.startsWith('/dashboard')) return '总览大屏'
    if (pathname.startsWith('/scheduling')) return '调度中心'
    if (pathname.startsWith('/asset')) return '评测资源'
    return null
  }, [pathname])

  const assetSection = useMemo(() => {
    if (pathname.includes('/asset/suite')) return '测试集'
    if (pathname.includes('/asset/target')) return '目标环境'
    return null
  }, [pathname])

  const scheduleSection = useMemo(() => {
    if (pathname.includes('/scheduling/parse')) return '解析与分块'
    if (pathname.includes('/scheduling/eval')) return '检索与回答'
    if (pathname.includes('/scheduling/sandbox')) return '沙箱管理'
    return null
  }, [pathname])

  const currentSection = scheduleSection || assetSection

  const menuItems = [
    { key: '总览大屏', icon: 'fa-solid fa-chart-line', path: '/dashboard' },
    {
      key: '调度中心',
      icon: 'fa-solid fa-robot',
      children: [
        { key: '解析与分块', icon: 'fa-solid fa-scissors', path: '/scheduling/parse' },
        { key: '检索与回答', icon: 'fa-solid fa-bullseye', path: '/scheduling/eval' },
        { key: '沙箱管理', icon: 'fa-solid fa-box-open', path: '/scheduling/sandbox' }
      ]
    },
    {
      key: '评测资源',
      icon: 'fa-solid fa-layer-group',
      children: [
        { key: '测试集', icon: 'fa-regular fa-file-lines', path: '/asset/suite' },
        { key: '目标环境', icon: 'fa-solid fa-plug-circle-bolt', path: '/asset/target' }
      ]
    }
  ]

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="brand">
          <i className="fa-solid fa-cubes-stacked" />
          <span>MLOps Eval</span>
        </div>
        <div className="menu">
          {menuItems.map((item) => (
            <div key={item.key}>
              <div
                className={`menu-item ${activeMenu === item.key ? 'active' : ''}`}
                onClick={() => {
                  if (item.path) {
                    navigate(item.path)
                  } else if (item.children) {
                    // Navigate to the first child by default when clicking parent
                    navigate(item.children[0].path)
                  }
                }}
              >
                <i className={item.icon} />
                <span>{item.key}</span>
                {item.children && (
                  <i 
                    className={`fa-solid fa-chevron-down`} 
                    style={{ 
                      marginLeft: 'auto', 
                      fontSize: 10, 
                      transition: 'transform 0.2s',
                      transform: activeMenu === item.key ? 'rotate(180deg)' : 'rotate(0deg)'
                    }} 
                  />
                )}
              </div>
            {item.key === '评测资源' && activeMenu === '评测资源' ? (
              <div className="submenu">
                {item.children?.map((sub) => (
                  <div
                    key={sub.key}
                    className={`submenu-item ${assetSection === sub.key ? 'active' : ''}`}
                    onClick={() => navigate(sub.path)}
                  >
                    <i className={sub.icon} />
                    <span>{sub.key}</span>
                  </div>
                ))}
              </div>
            ) : null}
            {item.key === '调度中心' && activeMenu === '调度中心' ? (
              <div className="submenu">
                {item.children?.map((sub) => (
                  <div
                    key={sub.key}
                    className={`submenu-item ${scheduleSection === sub.key ? 'active' : ''}`}
                    onClick={() => navigate(sub.path)}
                  >
                    <i className={sub.icon} />
                    <span>{sub.key}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          ))}
        </div>
        <div className="user-panel">
          <div className="avatar">{user.name.charAt(0)}</div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{user.name}</div>
            <div style={{ color: 'var(--text-sub)', fontSize: 12 }}>{user.role}</div>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="top-header">
          <div className="top-header-inner">
            <div className="breadcrumb">
              <span>MLOps Eval</span>
              {activeMenu ? (
                <>
                  <span>/</span>
                  <span>{activeMenu}</span>
                </>
              ) : null}
              {currentSection ? (
                <>
                  <span>/</span>
                  <span className="current">{currentSection}</span>
                </>
              ) : null}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button className="btn btn-ghost"><i className="fa-regular fa-bell" /></button>
              <button className="btn btn-ghost"><i className="fa-regular fa-square-check" /></button>
              <button className="btn btn-ghost"><i className="fa-solid fa-right-from-bracket" /></button>
            </div>
          </div>
        </header>

        <section className="scroll-view">
          <div className="scroll-inner">
            {children}
          </div>
        </section>
      </main>
    </div>
  )
}
