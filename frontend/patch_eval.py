with open('src/components/scheduling/EvalRunsSection.tsx', 'r') as f:
    content = f.read()

content = content.replace('className="asset-toolbar scheduling-toolbar"', 'className="asset-toolbar"')
content = content.replace('<div className="table-scroll scheduling-table-gap">', '<div className="panel-body">\n      <div className="table-scroll" style={{ marginTop: 16 }}>')
content = content.replace('      <input type="hidden" value={liveRunId} readOnly />\n    </div>\n  )\n}', '      <input type="hidden" value={liveRunId} readOnly />\n      </div>\n    </div>\n  )\n}')

with open('src/components/scheduling/EvalRunsSection.tsx', 'w') as f:
    f.write(content)
