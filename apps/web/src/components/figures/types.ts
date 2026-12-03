import React from 'react';

export interface SvgFigureProps extends React.SVGProps<SVGSVGElement> {
  accent?: string;
  size?: number | string;
}

