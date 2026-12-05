import React, { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Form,
  Input,
  Modal,
  Spin,
  Table,
  Tag,
  Typography,
} from "antd";
import { getApiErrorMessage } from "../../utils/apiErrors";
import { useAppStore } from "../../store/appStore";
import { CreateUserModal } from "./accounts_settings_ui/create_user_modal";
import { ChangePasswordModal } from "./accounts_settings_ui/change_password_modal";
import { ResetPasswordModal } from "./accounts_settings_ui/reset_password_modal";
import { CloseAccountButton } from "./accounts_settings_ui/close_account_button";
import { getCurrentUser, updateOwnDetails } from "../../services/user";
import {
  listUsers,
  updateUser as updateOtherUser,
  disableUser,
  enableUser,
  deleteUser,
  promoteToAdmin,
} from "../../services/adminUsers";
import "../../styles/accountManagement.css";

const { Paragraph } = Typography;

type AsyncState<T> = {
  data: T | null;
  isLoading: boolean;
  error: string | null;
};

function asyncInit<T>(): AsyncState<T> {
  return { data: null, isLoading: false, error: null };
}

export const AccountTab: React.FC = () => {
  const [userInfo, setUserInfo] = useState<AsyncState<User>>(asyncInit);
  const [isEditing, setIsEditing] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [draftUser, setDraftUser] = useState<User | null>(null);
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  // Persist the edited name/username/email. On failure (e.g. the username is
  // taken) stay in edit mode so the user can fix it.
  const saveDetails = async () => {
    if (!draftUser) return;
    setSavingDetails(true);
    setDetailsError(null);
    try {
      const saved = await updateOwnDetails({
        full_name: draftUser.full_name,
        username: draftUser.username,
        email: draftUser.email,
      });
      setUserInfo((s) => ({ ...s, data: saved }));
      setDraftUser(null);
      setIsEditing(false);
    } catch (err) {
      setDetailsError(getApiErrorMessage(err, "Couldn't save your details."));
    } finally {
      setSavingDetails(false);
    }
  };

  useEffect(() => {
    setUserInfo({ data: null, isLoading: true, error: null });
    getCurrentUser()
      .then((data) => setUserInfo({ data, isLoading: false, error: null }))
      .catch((err) =>
        setUserInfo({
          data: null,
          isLoading: false,
          error: err?.message ?? "Failed to load user info",
        })
      );
  }, []);

  if (userInfo.isLoading) {
    return (
      <div className="flex justify-center p-8">
        <Spin size="large" />
      </div>
    );
  }

  if (userInfo.error) {
    return <Alert type="error" title={userInfo.error} />;
  }

  if (!userInfo.data) return null;

  const user = userInfo.data;
  const displayedUser = isEditing ? draftUser ?? user : user;

  return (
    <div>
      <Paragraph>Change account settings and preferences.</Paragraph>
      {user.isSuperUser && <Tag color="orange">Admin</Tag>}
      {detailsError && (
        <Alert
          type="error"
          title={detailsError}
          showIcon
          style={{ margin: "12px 0" }}
        />
      )}
      <div className="account-details-container">
        <div className="account-details-item">
          <Form
            labelCol={{ span: 4 }}
            wrapperCol={{ span: 14 }}
            layout="vertical"
            disabled={!isEditing}
          >
            <Form.Item label="Name:">
              <Input
                value={displayedUser.full_name || "N/A"}
                size="small"
                onChange={(e) =>
                  setDraftUser((d) => ({
                    ...(d ?? user),
                    full_name: e.target.value,
                  }))
                }
              />
            </Form.Item>
            <Form.Item label="Username:">
              <Input
                value={displayedUser.username || "N/A"}
                size="small"
                onChange={(e) =>
                  setDraftUser((d) => ({
                    ...(d ?? user),
                    username: e.target.value,
                  }))
                }
              />
            </Form.Item>
            <Form.Item label="Email:">
              <Input
                value={displayedUser.email || "N/A"}
                size="small"
                onChange={(e) =>
                  setDraftUser((d) => ({
                    ...(d ?? user),
                    email: e.target.value,
                  }))
                }
              />
            </Form.Item>
          </Form>
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              justifyContent: "center",
            }}
          >
            {!isEditing ? (
              <Button
                variant="solid"
                color="primary"
                onClick={() => {
                  setDraftUser(user);
                  setIsEditing(true);
                }}
              >
                Edit Account Details
              </Button>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "row",
                  justifyContent: "center",
                  gap: "20px",
                }}
              >
                <Button
                  variant="outlined"
                  onClick={() => {
                    setDraftUser(null);
                    setDetailsError(null);
                    setIsEditing(false);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  variant="solid"
                  color="primary"
                  loading={savingDetails}
                  onClick={saveDetails}
                >
                  Update Account Details
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
      <ChangePasswordModal
        open={changingPassword}
        onClose={() => setChangingPassword(false)}
      />
      <div className="account-buttons-container">
        <Button variant="outlined" onClick={() => setChangingPassword(true)}>
          Change Password
        </Button>
        <CloseAccountButton action="disable" />
        <CloseAccountButton action="delete" />
      </div>
    </div>
  );
};

type EditUserFormValues = {
  full_name: string;
  username: string;
  email: string;
};

type ConfirmAction = {
  type: "disable" | "delete" | "promote";
  user: User;
};

// Wording for the confirmation dialog of each action.
const CONFIRM_COPY: Record<
  ConfirmAction["type"],
  { title: string; okText: string; body: (username: string) => string }
> = {
  delete: {
    title: "Delete User",
    okText: "Delete",
    body: (username) =>
      `Are you sure you want to delete "${username}"? This action cannot be undone.`,
  },
  disable: {
    title: "Disable User",
    okText: "Disable",
    body: (username) =>
      `Are you sure you want to disable "${username}"? They will no longer be able to sign in.`,
  },
  promote: {
    title: "Make Administrator",
    okText: "Make Admin",
    body: (username) =>
      `Make "${username}" an administrator? They'll be able to manage users and the alarm. ` +
      "Admins can't edit or remove other admins, so you won't be able to undo this yourself.",
  },
};

export const OtherAccountsTab: React.FC = () => {
  const [users, setUsers] = useState<AsyncState<User[]>>(asyncInit);

  const [userBeingEdited, setUserBeingEdited] = useState<User | null>(null);
  const [editForm] = Form.useForm<EditUserFormValues>();
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(
    null
  );
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const [enablingUuid, setEnablingUuid] = useState<string | null>(null);
  const [enableError, setEnableError] = useState<string | null>(null);

  const [createUserOpen, setCreateUserOpen] = useState(false);
  // You manage yourself under My Account, so you're not listed here.
  const currentUserUuid = useAppStore((s) => s.user?.user_uuid);
  const [userResettingPassword, setUserResettingPassword] = useState<User | null>(null);
  const [passwordResetFor, setPasswordResetFor] = useState<string | null>(null);

  // Add a newly created account to the table without refetching.
  const handleUserCreated = (user: User) => {
    setUsers((s) => ({ ...s, data: [...(s.data ?? []), user] }));
  };

  const fetchUsers = () => {
    setUsers({ data: null, isLoading: true, error: null });
    listUsers()
      .then((data) => setUsers({ data, isLoading: false, error: null }))
      .catch((err) =>
        setUsers({
          data: null,
          isLoading: false,
          error: getApiErrorMessage(err, "Failed to load users"),
        })
      );
  };

  useEffect(fetchUsers, []);

  const openEdit = (record: User) => {
    setEditError(null);
    setUserBeingEdited(record);
    editForm.setFieldsValue({
      full_name: record.full_name,
      username: record.username,
      email: record.email,
    });
  };

  const closeEdit = () => {
    setUserBeingEdited(null);
    setEditError(null);
    editForm.resetFields();
  };

  const handleEditSubmit = async () => {
    if (!userBeingEdited) return;
    let values: EditUserFormValues;
    try {
      values = await editForm.validateFields();
    } catch {
      return; // antd already surfaces field-level validation errors
    }
    setEditSaving(true);
    setEditError(null);
    try {
      const updated = await updateOtherUser(userBeingEdited.user_uuid, values);
      setUsers((s) => ({
        ...s,
        data: (s.data ?? []).map((u) =>
          u.user_uuid === updated.user_uuid ? updated : u
        ),
      }));
      closeEdit();
    } catch (err) {
      setEditError(getApiErrorMessage(err, "Failed to update user"));
    } finally {
      setEditSaving(false);
    }
  };

  const closeConfirm = () => {
    setConfirmAction(null);
    setConfirmError(null);
  };

  const handleConfirm = async () => {
    if (!confirmAction) return;
    setConfirmLoading(true);
    setConfirmError(null);
    // Swap a changed user into the table.
    const replaceUser = (updated: User) =>
      setUsers((s) => ({
        ...s,
        data: (s.data ?? []).map((u) =>
          u.user_uuid === updated.user_uuid ? updated : u
        ),
      }));
    try {
      if (confirmAction.type === "disable") {
        replaceUser(await disableUser(confirmAction.user.user_uuid));
      } else if (confirmAction.type === "promote") {
        replaceUser(await promoteToAdmin(confirmAction.user.user_uuid));
      } else {
        await deleteUser(confirmAction.user.user_uuid);
        setUsers((s) => ({
          ...s,
          data: (s.data ?? []).filter(
            (u) => u.user_uuid !== confirmAction.user.user_uuid
          ),
        }));
      }
      closeConfirm();
    } catch (err) {
      setConfirmError(
        getApiErrorMessage(err, `Failed to ${confirmAction.type} user`)
      );
    } finally {
      setConfirmLoading(false);
    }
  };

  const handleEnable = async (record: User) => {
    setEnableError(null);
    setEnablingUuid(record.user_uuid);
    try {
      const updated = await enableUser(record.user_uuid);
      setUsers((s) => ({
        ...s,
        data: (s.data ?? []).map((u) =>
          u.user_uuid === updated.user_uuid ? updated : u
        ),
      }));
    } catch (err) {
      setEnableError(getApiErrorMessage(err, "Failed to enable user"));
    } finally {
      setEnablingUuid(null);
    }
  };

  const columns = [
    {
      title: "Full Name",
      dataIndex: "full_name",
      key: "full_name",
    },
    {
      title: "Username",
      dataIndex: "username",
      key: "username",
    },
    {
      title: "Email",
      dataIndex: "email",
      key: "email",
    },
    {
      title: "Role",
      key: "isSuperUser",
      render: (_: unknown, record: User) => (
        <Tag color={record.isSuperUser ? "orange" : "blue"}>
          {record.isSuperUser ? "Admin" : "User"}
        </Tag>
      ),
    },
    {
      title: "Status",
      key: "disabled",
      render: (_: unknown, record: User) => (
        <Tag color={record.disabled ? "red" : "green"}>
          {record.disabled ? "Disabled" : "Active"}
        </Tag>
      ),
    },
    {
      title: "Actions",
      key: "actions",
      render: (_: unknown, record: User) =>
        !record.isSuperUser ? (
          <div className="account-actions-container">
            <Button
              variant="outlined"
              color="primary"
              onClick={() => openEdit(record)}
            >
              Edit
            </Button>
            <Button
              variant="outlined"
              color="primary"
              onClick={() => setUserResettingPassword(record)}
            >
              Reset Password
            </Button>
            {!record.disabled && (
              <Button
                variant="outlined"
                color="primary"
                onClick={() =>
                  setConfirmAction({ type: "promote", user: record })
                }
              >
                Make Admin
              </Button>
            )}
            {record.disabled ? (
              <Button
                variant="outlined"
                color="green"
                loading={enablingUuid === record.user_uuid}
                onClick={() => handleEnable(record)}
              >
                Enable
              </Button>
            ) : (
              <Button
                variant="outlined"
                color="orange"
                onClick={() =>
                  setConfirmAction({ type: "disable", user: record })
                }
              >
                Disable
              </Button>
            )}
            <Button
              variant="outlined"
              danger
              onClick={() => setConfirmAction({ type: "delete", user: record })}
            >
              Delete
            </Button>
          </div>
        ) : (
          // Admins can't change other admins; each manages their own account
          // under My Account (enforced by the backend too).
          <Typography.Text type="secondary">
            Managed by this admin
          </Typography.Text>
        ),
    },
  ];

  if (users.isLoading) {
    return (
      <div className="flex justify-center p-8">
        <Spin size="large" />
      </div>
    );
  }

  if (users.error) {
    return <Alert type="error" title={users.error} />;
  }

  return (
    <div>
      <Modal
        title={`Edit ${userBeingEdited?.username ?? "User"}`}
        closable={{ "aria-label": "Custom Close Button" }}
        open={!!userBeingEdited}
        onOk={handleEditSubmit}
        onCancel={closeEdit}
        confirmLoading={editSaving}
        okText="Save Changes"
      >
        {editError && (
          <Alert
            type="error"
            title={editError}
            showIcon
            style={{ marginBottom: 12 }}
          />
        )}
        <Form form={editForm} layout="vertical">
          <Form.Item
            name="full_name"
            label="Full Name"
            rules={[{ required: true, message: "Full name is required" }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="username"
            label="Username"
            rules={[{ required: true, message: "Username is required" }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="email"
            label="Email"
            rules={[
              { required: true, message: "Email is required" },
              { type: "email", message: "Enter a valid email" },
            ]}
          >
            <Input />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={confirmAction ? CONFIRM_COPY[confirmAction.type].title : ""}
        closable={{ "aria-label": "Custom Close Button" }}
        open={!!confirmAction}
        onOk={handleConfirm}
        onCancel={closeConfirm}
        confirmLoading={confirmLoading}
        okText={confirmAction ? CONFIRM_COPY[confirmAction.type].okText : ""}
        okButtonProps={{ danger: confirmAction?.type !== "promote" }}
      >
        {confirmError && (
          <Alert
            type="error"
            title={confirmError}
            showIcon
            style={{ marginBottom: 12 }}
          />
        )}
        <Paragraph>
          {confirmAction &&
            CONFIRM_COPY[confirmAction.type].body(confirmAction.user.username)}
        </Paragraph>
      </Modal>

      <ResetPasswordModal
        user={userResettingPassword}
        onDone={(user) => setPasswordResetFor(user.username)}
        onClose={() => setUserResettingPassword(null)}
      />

      <CreateUserModal
        open={createUserOpen}
        onCreated={handleUserCreated}
        onClose={() => setCreateUserOpen(false)}
      />

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 12,
        }}
      >
        <Paragraph style={{ margin: 0 }}>
          Manage other user accounts in the system.
        </Paragraph>
        <Button type="primary" onClick={() => setCreateUserOpen(true)}>
          Add User
        </Button>
      </div>
      {passwordResetFor && (
        <Alert
          type="success"
          title={`Password reset for ${passwordResetFor}. They've been signed out everywhere.`}
          showIcon
          closable={{ afterClose: () => setPasswordResetFor(null) }}
          style={{ marginBottom: 12 }}
        />
      )}
      {enableError && (
        <Alert
          type="error"
          title={enableError}
          showIcon
          closable={{ afterClose: () => setEnableError(null) }}
          style={{ marginBottom: 12 }}
        />
      )}
      <Table
        dataSource={(users.data ?? []).filter(
          (u) => u.user_uuid !== currentUserUuid
        )}
        columns={columns}
        rowKey="user_uuid"
      />
    </div>
  );
};
