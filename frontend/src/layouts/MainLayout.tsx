import React from 'react'
import { useAuth } from '../contexts/AuthContext'

interface MainLayoutProps {
  children: React.ReactNode
  activeMenu: '总览大屏' | '调度中心' | '评测资源' | null
  setActiveMenu: (val: '总览大屏' | '调度中心' | '评测资源' | null) => void
  assetSection: '测试集' | '目标环境'
  setAssetSection: (val: '测试集' | '目标环境') => void
  scheduleSection: '解析与分块' | '检索与回答' | '沙箱管理'
  setScheduleSection: (val: '解析与分块' | '检索与回答' | '沙箱管理') => void
}

export const MainLayout: React.FC<MainLayoutProps> = ({
  children,
  activeMenu,
  setActiveMenu,
  assetSection,
  setAssetSection,
  scheduleSection,
  setScheduleSection
}) => {
  const { user } = useAuth()

  const menuItems = [
    { key: '总览大屏', icon: 'fa-solid fa-chart-line' },
    {
      key: '调度中心',
      icon: 'fa-solid fa-robot',
      children: [
        { key: '解析与分块', icon: 'fa-solid fa-scissors' },
        { key: '检索与回答', icon: 'fa-solid fa-bullseye' },
        { key: '沙箱管理', icon: 'fa-solid fa-box-open' }
      ]
    },
    {
      key: '评测资源',
      icon: 'fa-solid fa-layer-group',
      children: [
        { key: '测试集', icon: 'fa-regular fa-file-lines' },
        { key: '目标环境', icon: 'fa-solid fa-plug-circle-bolt' }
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
                  if (activeMenu === item.key) {
                    setActiveMenu(null)
                  } else {
                    setActiveMenu(item.key as any)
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
                    onClick={() => {
                      setActiveMenu('评测资源')
                      setAssetSection(sub.key as any)
                    }}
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
                    onClick={() => {
                      setActiveMenu('调度中心')
                      setScheduleSection(sub.key as any)
                    }}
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
              <span>/</span>
              <span className="current">{activeMenu || '欢迎'}</span>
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
