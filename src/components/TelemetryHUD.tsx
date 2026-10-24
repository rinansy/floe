import React from 'react';
import { Cpu, HardDrive, Battery, BatteryCharging, Clock } from 'lucide-react';
import { TelemetryData } from '../types';

interface TelemetryHUDProps {
  data: TelemetryData;
}

export const TelemetryHUD: React.FC<TelemetryHUDProps> = ({ data }) => {
  const [time, setTime] = React.useState(new Date());

  React.useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="grid grid-cols-4 gap-3 w-full h-full items-center">
      {/* 1. CPU Load */}
      <div className="flex flex-col gap-1 p-2.5 rounded-xl bg-white/3 border border-white/10">
        <div className="flex items-center justify-between text-xs text-white/60">
          <span className="flex items-center gap-1.5 font-medium">
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            <span>CPU</span>
          </span>
          <span className="font-mono text-white/90">{data.cpu_usage.toFixed(1)}%</span>
        </div>
        <div className="w-full bg-white/10 h-1.5 rounded-full overflow-hidden mt-1">
          <div
            className="bg-cyan-400 h-full rounded-full transition-all duration-500"
            style={{ width: `${Math.min(100, data.cpu_usage)}%` }}
          />
        </div>
      </div>

      {/* 2. RAM Usage */}
      <div className="flex flex-col gap-1 p-2.5 rounded-xl bg-white/3 border border-white/10">
        <div className="flex items-center justify-between text-xs text-white/60">
          <span className="flex items-center gap-1.5 font-medium">
            <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
            <span>RAM</span>
          </span>
          <span className="font-mono text-white/90">{data.ram_usage.toFixed(1)}%</span>
        </div>
        <div className="w-full bg-white/10 h-1.5 rounded-full overflow-hidden mt-1">
          <div
            className="bg-emerald-400 h-full rounded-full transition-all duration-500"
            style={{ width: `${Math.min(100, data.ram_usage)}%` }}
          />
        </div>
      </div>

      {/* 3. Battery Status */}
      <div className="flex flex-col gap-1 p-2.5 rounded-xl bg-white/3 border border-white/10">
        <div className="flex items-center justify-between text-xs text-white/60">
          <span className="flex items-center gap-1.5 font-medium">
            {data.is_charging ? (
              <BatteryCharging className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <Battery className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>Battery</span>
          </span>
          <span className="font-mono text-white/90">
            {data.battery_percent !== null ? `${data.battery_percent}%` : 'AC'}
          </span>
        </div>
        <div className="w-full bg-white/10 h-1.5 rounded-full overflow-hidden mt-1">
          <div
            className="bg-amber-400 h-full rounded-full transition-all duration-500"
            style={{ width: `${data.battery_percent ?? 100}%` }}
          />
        </div>
      </div>

      {/* 4. Local Clock */}
      <div className="flex flex-col justify-center items-center p-2.5 rounded-xl bg-white/3 border border-white/10">
        <div className="flex items-center gap-1 text-[11px] text-white/50 mb-0.5">
          <Clock className="w-3 h-3" />
          <span>Local Time</span>
        </div>
        <div className="text-base font-bold font-mono tracking-tight text-white">
          {time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
        </div>
      </div>
    </div>
  );
};
