with open('src/components/scheduling/ParseRunsSection.tsx', 'r') as f:
    content = f.read()

content = content.replace('<div className="asset-table-wrap table-scroll scheduling-table-gap">', '<div className="panel-body">\n      <div className="asset-table-wrap table-scroll" style={{ marginTop: 16 }}>')
content = content.replace('<div className="asset-table-wrap scheduling-table-gap">', '<div className="panel-body">\n      <div className="asset-table-wrap table-scroll" style={{ marginTop: 16 }}>')

with open('src/components/scheduling/ParseRunsSection.tsx', 'w') as f:
    f.write(content)
