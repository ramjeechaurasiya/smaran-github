import React from 'react';
import { Link } from 'react-router-dom';
import { Map } from 'lucide-react';
import { Button } from '../../components/ui/index.js';
import smaranIcon from '../../assets/smaran_icon_v3.svg';

export const NotFoundPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-bg-app text-text-main flex items-center justify-center p-4 sm:p-6 transition-colors duration-200">
      <main className="w-full max-w-[440px] bg-surface border border-border rounded-3xl p-8 sm:p-10 shadow-sm text-center flex flex-col items-center gap-5">
        {/* Smaran notebook logo */}
        <img
          src={smaranIcon}
          alt="Smaran Logo"
          className="w-12 h-12 object-contain rounded-xl"
        />

        {/* Circular pink badge with Map icon */}
        <div className="w-11 h-11 rounded-full bg-accent/20 border border-accent/40 flex items-center justify-center text-accent">
          <Map className="w-5 h-5 text-accent" />
        </div>

        <div>
          <h1 className="text-2xl font-bold font-sans text-text-main tracking-tight">
            This page wandered off
          </h1>
          <p className="text-xs text-text-muted mt-2 leading-relaxed">
            The link may be old or the page may have moved. Your study data is safe.
          </p>
        </div>

        <Link to="/auth/login" className="w-full mt-1">
          <Button variant="primary" size="lg" className="w-full">
            Go to home
          </Button>
        </Link>
      </main>
    </div>
  );
};
