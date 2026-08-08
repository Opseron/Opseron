import React from "react";
import type { Meta, StoryObj } from "@storybook/react";
import { PageHeader } from "./PageHeader";
import { Button } from "../ui/Button";

const meta: Meta<typeof PageHeader> = {
  title: "Layout/PageHeader",
  component: PageHeader,
  tags: ["autodocs"] };

export default meta;
type Story = StoryObj<typeof PageHeader>;

export const Default: Story = {
  args: {
    title: "Employees",
    subtitle: "Manage your workforce" } };

export const WithActions: Story = {
  args: {
    title: "Accounts",
    subtitle: "All customer accounts" },
  render: (args) => (
    <PageHeader
      {...args}
      actions={
        <>
          <Button variant="neutral" size="sm">Export</Button>
          <Button variant="primary" size="sm">New Account</Button>
        </>
      }
    />
  ) };

export const TitleOnly: Story = {
  args: { title: "Dashboard" } };
