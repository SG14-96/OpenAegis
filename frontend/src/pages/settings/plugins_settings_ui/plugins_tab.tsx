import React, { useState } from "react";
import { Alert } from "antd";
import { ActivePluginCard } from "./active_plugin_card";
import { PluginBrowser } from "./plugin_browser";
import { attachPlugin, type PluginSetupValues } from "../../../services/plugins";
import { useAppStore } from "../../../store/appStore";

// Settings › Plugins: shows which plugin the alarm uses and lets an admin
// pick a different one (or reconfigure the current one).
export const PluginsTab: React.FC = () => {
  const activePlugin = useAppStore((s) => s.activePlugin);
  const setActivePlugin = useAppStore((s) => s.setActivePlugin);
  const [justInstalled, setJustInstalled] = useState<string | null>(null);

  const handleInstall = async (model: PluginModel, values: PluginSetupValues) => {
    setJustInstalled(null);
    // If no alarm exists yet this creates one, named after the plugin; the
    // setup wizard is the place to choose a name.
    const pluginName = await attachPlugin(model.module_path, values, model.manifest?.name ?? model.name);
    setActivePlugin({ plugin: pluginName, status: "loaded" });
    setJustInstalled(pluginName);
  };

  return (
    <div>
      <ActivePluginCard />
      {justInstalled && (
        <Alert
          type="success"
          title={`${justInstalled} is installed and running.`}
          showIcon
          closable={{ afterClose: () => setJustInstalled(null) }}
          style={{ marginBottom: 12 }}
        />
      )}
      <PluginBrowser
        onInstall={handleInstall}
        activePluginName={activePlugin.status === "loaded" ? activePlugin.plugin : null}
      />
    </div>
  );
};
