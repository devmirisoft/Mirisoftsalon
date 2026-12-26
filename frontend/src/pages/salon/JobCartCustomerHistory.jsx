/* eslint-disable react-hooks/set-state-in-effect */
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Col, Row, Spinner } from "reactstrap";
import { Button, Icon } from "@/components/Component";
import DataGrid from "@/components/salon/DataGrid";
import ToastMessage from "@/components/salon/ToastMessage";
import PageShell from "@/components/salon/PageShell";
import StatusBadge from "@/components/salon/StatusBadge";
import { salonApi } from "@/services/salonApi";
import { formatDate, formatMoney, labelize } from "@/utils/salonFormat";

// Filled dot per used redemption, grey dot per remaining one.
const UsageDots = ({ used = 0, total = 0 }) => {
  if (!total || total > 60) return null;
  return (
    <span className="d-inline-flex flex-wrap gap-1 align-items-center">
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          title={`${used} of ${total} used`}
          style={{
            width: 10,
            height: 10,
            borderRadius: "50%",
            display: "inline-block",
            background: index < used ? "#816bff" : "#dbdfea",
          }}
        />
      ))}
    </span>
  );
};

const JobCartCustomerHistory = () => {
  const { customerId } = useParams();
  const navigate = useNavigate();
  const [customer, setCustomer] = useState(null);
  const [summary, setSummary] = useState(null);
  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    totalPages: 1,
    total: 0,
  });
  const [appointmentRows, setAppointmentRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(
    async (page = 1) => {
      setLoading(true);
      setError("");
      try {
        const [customerResponse, summaryResponse, jobsResponse, appointmentsResponse] =
          await Promise.all([
            salonApi.customers.get(customerId),
            salonApi.jobCarts.customerSummary({ customerId }).catch(() => null),
            salonApi.jobCarts.list({
              customerId,
              page,
              limit: 20,
            }),
            salonApi.appointments.list({ customerId }),
          ]);
        setCustomer(customerResponse.data);
        setSummary(summaryResponse?.data || null);
        setRows(jobsResponse.data || []);
        setPagination(
          jobsResponse.pagination || {
            page,
            totalPages: 1,
            total: 0,
          }
        );
        // Booked appointments only — walk-in job carts are the same table
        // and already shown in the Job History section above.
        setAppointmentRows(
          (appointmentsResponse.data || []).filter(
            (appointment) => !appointment.walkInJobCart
          )
        );
      } catch (loadError) {
        setError(loadError.message);
      } finally {
        setLoading(false);
      }
    },
    [customerId]
  );

  useEffect(() => {
    load(1);
  }, [load]);

  return (
    <PageShell
      title={customer ? `${customer.name}'s Profile` : "Customer Profile"}
      description={
        customer
          ? `${customer.phone || "No phone"} - ${customer.customerCode}`
          : "Full job and appointment history for this customer"
      }
      tools={
        <Button color="light" outline onClick={() => navigate("/customers")}>
          <Icon name="arrow-left" /> Back to Customers
        </Button>
      }
    >
      <ToastMessage message={error} clear={setError} />

      {loading && !customer ? (
        <div className="text-center py-5">
          <Spinner color="primary" />
        </div>
      ) : customer ? (
        <>
          <div className="card card-bordered mb-4">
            <div className="card-inner">
              <h6 className="overline-title text-primary mb-3">Profile</h6>
              <Row className="g-3">
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Customer</span>
                  <strong>{customer.name}</strong>
                </Col>
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Phone</span>
                  <strong>{customer.phone || "—"}</strong>
                </Col>
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Email</span>
                  <strong>{customer.email || "—"}</strong>
                </Col>
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Customer code</span>
                  <strong>{customer.customerCode || "—"}</strong>
                </Col>
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Status</span>
                  <strong>{labelize(customer.status || "") || "—"}</strong>
                </Col>
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Date of birth</span>
                  <strong>{customer.dob ? formatDate(customer.dob) : "—"}</strong>
                </Col>
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Anniversary</span>
                  <strong>
                    {customer.anniversaryDate
                      ? formatDate(customer.anniversaryDate)
                      : "—"}
                  </strong>
                </Col>
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Customer since</span>
                  <strong>
                    {formatDate(summary?.customerSince || customer.createdAt)}
                  </strong>
                </Col>
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">GST</span>
                  <strong>{customer.gst || "—"}</strong>
                </Col>
                {(summary?.customNotes || customer.customNotes) && (
                  <Col sm="12" lg="9">
                    <span className="text-soft d-block">Notes</span>
                    <strong>{summary?.customNotes || customer.customNotes}</strong>
                  </Col>
                )}
              </Row>
            </div>
          </div>

          <div className="card card-bordered mb-4">
            <div className="card-inner">
              <h6 className="overline-title text-primary mb-3">
                Visits &amp; spending
              </h6>
              <Row className="g-3">
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Total visits</span>
                  <strong>{summary?.totalVisits ?? pagination.total ?? 0}</strong>
                </Col>
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Total jobs</span>
                  <strong>{pagination.total || 0}</strong>
                </Col>
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Last visit</span>
                  <strong>
                    {summary?.lastVisitDate
                      ? formatDate(summary.lastVisitDate)
                      : "—"}
                  </strong>
                </Col>
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Preferred staff</span>
                  <strong>
                    {summary?.preferredStaff?.staffName || "Not known"}
                  </strong>
                  {summary?.preferredStaff?.serviceCount ? (
                    <span className="text-soft d-block small">
                      {summary.preferredStaff.serviceCount} services
                    </span>
                  ) : null}
                </Col>
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Total spent</span>
                  <strong>{formatMoney(summary?.totalSpent)}</strong>
                </Col>
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Average spend</span>
                  <strong>{formatMoney(summary?.averageSpend)}</strong>
                  <span className="text-soft d-block small">
                    over {summary?.invoiceCount ?? 0} bills
                  </span>
                </Col>
                <Col sm="6" lg="2">
                  <span className="text-soft d-block">Wallet</span>
                  <strong>{formatMoney(customer.walletBalance)}</strong>
                </Col>
                <Col sm="6" lg="2">
                  <span className="text-soft d-block">Outstanding</span>
                  <strong
                    className={
                      Number(customer.outstandingAmount) > 0 ? "text-danger" : ""
                    }
                  >
                    {formatMoney(customer.outstandingAmount)}
                  </strong>
                </Col>
                <Col sm="6" lg="2">
                  <span className="text-soft d-block">Loyalty points</span>
                  <strong>{customer.loyaltyPoints ?? 0}</strong>
                </Col>
              </Row>
            </div>
          </div>

          <div className="card card-bordered mb-4">
            <div className="card-inner">
              <h6 className="overline-title text-primary mb-3">
                Membership &amp; packages
              </h6>
              <Row className="g-3">
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Membership</span>
                  <strong>
                    {summary?.membershipName ||
                      customer.membership?.name ||
                      "None"}
                  </strong>
                </Col>
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Membership status</span>
                  <div>
                    {summary?.membershipStatus ? (
                      <StatusBadge value={summary.membershipStatus} />
                    ) : (
                      <strong>—</strong>
                    )}
                  </div>
                </Col>
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Member since</span>
                  <strong>
                    {summary?.membershipStartsAt
                      ? formatDate(summary.membershipStartsAt)
                      : "—"}
                  </strong>
                </Col>
                <Col sm="6" lg="3">
                  <span className="text-soft d-block">Valid until</span>
                  <strong>
                    {summary?.membershipExpiresAt
                      ? formatDate(summary.membershipExpiresAt)
                      : "—"}
                  </strong>
                </Col>
              </Row>

              {summary?.activePackages?.length ? (
                <div className="mt-4">
                  <h6 className="mb-2">Active packages</h6>
                  {summary.activePackages.map((item) => (
                    <div
                      key={item.customerPackageId}
                      className="border rounded p-3 mb-2"
                    >
                      <div className="d-flex justify-content-between flex-wrap gap-2">
                        <strong>{item.packageName}</strong>
                        <span className="text-soft small">
                          valid to {formatDate(item.validUntil)}
                          {item.soldByStaffName
                            ? ` • sold by ${item.soldByStaffName}`
                            : ""}
                        </span>
                      </div>
                      {item.maxRedemptions ? (
                        <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mt-2">
                          <span className="small">Overall redemptions</span>
                          <span className="d-flex align-items-center gap-2">
                            <UsageDots
                              used={
                                item.maxRedemptions - item.remainingRedemptions
                              }
                              total={item.maxRedemptions}
                            />
                            <span className="text-soft small">
                              {item.maxRedemptions - item.remainingRedemptions}/
                              {item.maxRedemptions} used
                            </span>
                          </span>
                        </div>
                      ) : null}
                      {(item.serviceBalances || []).map((balance) => (
                        <div
                          key={balance.balanceId}
                          className="d-flex justify-content-between align-items-center flex-wrap gap-2 mt-2"
                        >
                          <span className="small">{balance.serviceName}</span>
                          <span className="d-flex align-items-center gap-2">
                            <UsageDots
                              used={balance.usedQuantity}
                              total={balance.includedQuantity}
                            />
                            <span className="text-soft small">
                              {balance.usedQuantity}/{balance.includedQuantity}{" "}
                              used • {balance.remainingQuantity} left
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-soft mt-3 mb-0">No active packages.</p>
              )}
            </div>
          </div>

          <div className="d-flex justify-content-between mb-2">
            <h5 className="mb-0">Job History</h5>
            <span className="text-soft">
              {pagination.total || 0} jobs linked to {customer.phone}
            </span>
          </div>
          <DataGrid
            loading={loading}
            rows={rows}
            emptyText="No job carts are linked to this customer."
            columns={[
              { key: "jobCartId", label: "Job Cart ID" },
              {
                key: "startTime",
                label: "Date & Time",
                render: (value) => formatDate(value, true),
              },
              {
                key: "items",
                label: "Services",
                render: (value) =>
                  value?.length
                    ? value.map((item) => item.serviceName).join(", ")
                    : "—",
              },
              {
                key: "staff",
                label: "Staff",
                render: (value) => value?.name || "Unassigned",
              },
              {
                key: "invoice",
                label: "Amount",
                render: (value) =>
                  formatMoney(value?.totalAmount ?? value?.subtotalAmount),
              },
              {
                key: "status",
                label: "Status",
                render: (value) => <StatusBadge value={value} />,
              },
            ]}
            onView={(row) => navigate(`/job-carts/${row.id}`)}
          />

          <div className="d-flex justify-content-between align-items-center mt-3">
            <Button
              color="light"
              size="sm"
              disabled={pagination.page <= 1 || loading}
              onClick={() => load(pagination.page - 1)}
            >
              Previous
            </Button>
            <span className="text-soft">
              Page {pagination.page || 1} of {pagination.totalPages || 1}
            </span>
            <Button
              color="light"
              size="sm"
              disabled={
                pagination.page >= pagination.totalPages || loading
              }
              onClick={() => load(pagination.page + 1)}
            >
              Next
            </Button>
          </div>

          <div className="d-flex justify-content-between mb-2 mt-5">
            <h5 className="mb-0">Appointment History</h5>
            <span className="text-soft">
              {appointmentRows.length} booked appointments
            </span>
          </div>
          <DataGrid
            loading={loading}
            rows={appointmentRows}
            emptyText="No booked appointments for this customer."
            columns={[
              { key: "appointmentCode", label: "Appointment ID" },
              {
                key: "startTime",
                label: "Date & Time",
                render: (value) => formatDate(value, true),
              },
              {
                key: "items",
                label: "Services",
                render: (value) =>
                  value?.length
                    ? value.map((item) => item.service?.name || item.serviceName).join(", ")
                    : "—",
              },
              {
                key: "staff",
                label: "Staff",
                render: (value) => value?.name || "Unassigned",
              },
              {
                key: "status",
                label: "Status",
                render: (value) => <StatusBadge value={value} />,
              },
            ]}
            onView={() => navigate("/appointments")}
          />

          <div className="d-flex justify-content-between mb-2 mt-5">
            <h5 className="mb-0">Products Purchased</h5>
            <span className="text-soft">
              {summary?.productPurchases?.length || 0} product lines
            </span>
          </div>
          <DataGrid
            loading={loading}
            rows={summary?.productPurchases || []}
            emptyText="This customer has not bought any products."
            columns={[
              {
                key: "date",
                label: "Date",
                render: (value) => formatDate(value),
              },
              { key: "productName", label: "Product" },
              { key: "quantity", label: "Qty" },
              {
                key: "unitPrice",
                label: "Unit Price",
                render: (value) => formatMoney(value),
              },
              {
                key: "lineTotal",
                label: "Total Cost",
                render: (value) => formatMoney(value),
              },
              {
                key: "soldByStaffName",
                label: "Sold By",
                render: (value) => value || "—",
              },
              { key: "invoiceCode", label: "Invoice" },
            ]}
            onView={(row) => navigate(`/billing/invoices/${row.invoiceId}`)}
          />
        </>
      ) : null}
    </PageShell>
  );
};

export default JobCartCustomerHistory;
