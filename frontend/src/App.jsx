import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import './index.css';
import Navbar from './components/Navbar';
import Home from './pages/Home';
import Footer from './components/Footer';
import { ToastContainer } from 'react-toastify';

const Login = lazy(() => import('./pages/Login'));
const About = lazy(() => import('./pages/About'));
const Contact = lazy(() => import('./pages/Contact'));
const MyProfile = lazy(() => import('./pages/MyProfile'));
const MyAppointments = lazy(() => import('./pages/MyAppointments'));
const Appointment = lazy(() => import('./pages/Appointment'));
const Doctors = lazy(() => import('./pages/Doctors'));

const App = () => {
  return (
    <div className = 'mx-4 sm:mx-[10%]'>
      <ToastContainer />
      <Navbar />
      <Suspense fallback={<div className="min-h-[60vh]" />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/doctors" element={<Doctors />} />
        <Route path="/doctors/:speciality" element={<Doctors />} />
        <Route path="/login" element={<Login />} />
        <Route path="/about" element={<About />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/my-profile" element={<MyProfile />} />
        <Route path="/my-appointment" element={<MyAppointments />} />
       <Route path='/appointment/:docId' element={<Appointment />} />
      </Routes>
      </Suspense>
      <Footer />
      </div>
  );
};

export default App;
