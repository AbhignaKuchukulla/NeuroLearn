import React from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import Login from './pages/Login'
import Register from './pages/Register'
import Dashboard from './pages/Dashboard'
import Assessment from './pages/Assessment'
import Learn from './pages/Learn'
import ContentList from './pages/ContentList'
import ContentView from './pages/ContentView'
import Study from './pages/Study'
import Progress from './pages/Progress'
import Layout from './components/Layout'

export default function App() {
  return (
    <BrowserRouter>
      <Layout>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/assessment" element={<Assessment />} />
          <Route path="/learn" element={<Learn />} />
          <Route path="/content" element={<ContentList />} />
          <Route path="/content/:id" element={<ContentView />} />
          <Route path="/study/:id" element={<Study />} />
          <Route path="/progress" element={<Progress />} />
          <Route path="/" element={<div className="index-hero"><p>React frontend scaffolded with Vite.</p></div>} />
        </Routes>
      </Layout>
    </BrowserRouter>
  )
}
