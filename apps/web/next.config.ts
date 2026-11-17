import path from "node:path";
import type { NextConfig } from "next";

const CROSS_DRIVE_RELATIVE_RE = /^\.\/([A-Za-z]:\/.*)$/;

const nextConfig: NextConfig = {
  typedRoutes: true,
  outputFileTracingRoot: path.resolve(__dirname, "../.."),
  webpack(config) {
    config.plugins = config.plugins ?? [];
    config.plugins.push({
      apply(compiler: {
        hooks: {
          normalModuleFactory: {
            tap: (
              name: string,
              fn: (nmf: {
                hooks: {
                  beforeResolve: {
                    tap: (
                      pluginName: string,
                      handler: (resolveData: { request?: string }) => void,
                    ) => void;
                  };
                };
              }) => void,
            ) => void;
          };
        };
      }) {
        compiler.hooks.normalModuleFactory.tap(
          "CrossDriveWindowsPathFix",
          (nmf) => {
            nmf.hooks.beforeResolve.tap(
              "CrossDriveWindowsPathFix",
              (resolveData) => {
                if (typeof resolveData.request === "string") {
                  const match = CROSS_DRIVE_RELATIVE_RE.exec(
                    resolveData.request,
                  );
                  if (match) {
                    resolveData.request = match[1];
                  }
                }
              },
            );
          },
        );
      },
    });
    return config;
  },
};

export default nextConfig;
