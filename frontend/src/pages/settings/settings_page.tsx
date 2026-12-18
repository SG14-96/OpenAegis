import React from "react";
import { Tabs, Typography } from "antd";
import { useAppStore } from "../../store/appStore";
import { AccountTab, OtherAccountsTab } from "./tab_contents";
import { PluginsTab } from "./plugins_settings_ui/plugins_tab";

export const SettingsPage: React.FC = () => {
  const isAdmin = useAppStore((s) => !!s.user?.isSuperUser);

  const tabItems = [
    { key: "account", label: "My Account", children: <AccountTab /> },
    // Managing other accounts and the alarm's plugin are admin-only on the
    // backend, so only admins see those tabs at all. Everyone else operates
    // the alarm from the Home page.
    ...(isAdmin
      ? [
          {
            key: "other-accounts",
            label: "Other Accounts",
            children: <OtherAccountsTab />,
          },
          { key: "plugins", label: "Plugins", children: <PluginsTab /> },
        ]
      : []),
  ];

  return (
    <div className="settings-page p-6" style={{ marginTop: "15px" }}>
      <Typography.Title level={1}>Settings</Typography.Title>
      <Tabs items={tabItems} />
    </div>
  );
};
