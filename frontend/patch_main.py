with open('src/main.tsx', 'r') as f:
    content = f.read()

content = content.replace("import App from './App.tsx'", "import { BrowserRouter } from 'react-router-dom'\nimport App from './App.tsx'")
content = content.replace("<AuthProvider>", "<BrowserRouter>\n      <AuthProvider>")
content = content.replace("</AuthProvider>", "</AuthProvider>\n      </BrowserRouter>")

with open('src/main.tsx', 'w') as f:
    f.write(content)
