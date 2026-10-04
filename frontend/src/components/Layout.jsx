import {Outlet} from 'react-router-dom';
import Sidebar from './SideBar';
export default function Layout () {
  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      {/* 
        Note: You might need to dynamically pass the targetStudentId to the sidebar 
        based on your auth context or URL params depending on who is logged in.
      */}
      <Sidebar /> 
      
      <main className="flex-1 overflow-y-auto">
        {/* <Outlet /> represents the current page being routed to */}
        <Outlet /> 
      </main>
    </div>
  );
};

