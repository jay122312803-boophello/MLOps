import React from 'react'

export const Dashboard: React.FC = () => {
  return (
    <div className="panel-canvas">
      <div className="panel-frame">
        <div className="page-head">
          <div className="page-head-left">
            <div className="page-title-row">
              <h1 className="page-title">总览大屏</h1>
            </div>
            <div style={{ color: 'var(--text-sub)', fontSize: 14 }}>总览页面用于承载漏斗、趋势、质量评分等聚合指标（当前为预留位）</div>
          </div>
        </div>
        <div className="empty-state">
          <div className="empty-icon"><i className="fa-solid fa-chart-pie" /></div>
          指标总览模块预留中
        </div>
      </div>
    </div>
  )
}
