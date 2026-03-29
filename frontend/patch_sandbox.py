with open('src/components/scheduling/SandboxManagementSection.tsx', 'r') as f:
    content = f.read()

content = content.replace('className="asset-toolbar scheduling-toolbar"', 'className="asset-toolbar"')
content = content.replace('<div className="asset-table-wrap table-scroll scheduling-table-gap">', '<div className="panel-body">\n      <div className="asset-table-wrap table-scroll" style={{ marginTop: 16 }}>')
content = content.replace('        </table>\n      </div>\n    </div>\n  )\n}', '        </table>\n      </div>\n      </div>\n    </div>\n  )\n}')

with open('src/components/scheduling/SandboxManagementSection.tsx', 'w') as f:
    f.write(content)
